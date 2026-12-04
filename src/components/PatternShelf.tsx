import { makeProject } from '../lib/model';
import { makeYokeProject } from '../lib/yoke-design';
import './pattern-shelf.css';

const studies = [
  {
    key: 'juniper',
    project: makeYokeProject(),
    form: 'Circular yoke',
    image: '/assets/juniper-cover.webp',
    width: 850,
    height: 708,
    alt: 'Spruce trees knitted around the neck of an ivory sweater.',
  },
  {
    key: 'tideline',
    project: makeProject('tideline'),
    form: 'Wave repeat',
    image: '/assets/tideline-repeat.webp',
    width: 320,
    height: 254,
    alt: 'Bands of cream and pale blue stitches rippling across deep teal wool.',
  },
  {
    key: 'moorland',
    project: makeProject('moorland'),
    form: 'Diamond repeat',
    image: '/assets/moorland-repeat.webp',
    width: 320,
    height: 254,
    alt: 'Cream diamonds and ochre stitches on a plum ground.',
  },
] as const;

export default function PatternShelf() {
  return (
    <section className="pattern-shelf" aria-labelledby="pattern-shelf-title">
      <header className="pattern-shelf-head">
        <h2 id="pattern-shelf-title">Pattern book</h2>
        <a href="/swatch/?panel=library">Browse all patterns</a>
      </header>
      <ul className="pattern-shelf-list">
        {studies.map(({ key, project, form, image, width, height, alt }) => (
          <li key={key}>
            <a
              className="pattern-shelf-study"
              href={'/swatch/?sample=' + key + '&view=chart'}
              aria-label={'Edit the ' + project.name + ' chart'}
              aria-describedby={'pattern-shelf-' + key}
            >
              <div className={'pattern-shelf-plate plate-' + key}>
                <img src={image} alt={alt} width={width} height={height} loading="lazy" />
              </div>
              <div className="pattern-shelf-caption">
                <div className="pattern-shelf-title-row">
                  <h3>{project.name}</h3>
                  <span
                    className="pattern-shelf-yarns"
                    role="img"
                    aria-label={'Yarn palette: ' + project.yarns.map((yarn) => yarn.name).join(', ')}
                    title={project.yarns.map((yarn) => yarn.name).join(' · ')}
                  >
                    {project.yarns.map((yarn) => (
                      <i key={yarn.id} style={{ backgroundColor: yarn.color }} />
                    ))}
                  </span>
                </div>
                <p id={'pattern-shelf-' + key}>
                  <span>{form}</span>
                  <span>{project.width} stitches × {project.height} rows</span>
                </p>
              </div>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
